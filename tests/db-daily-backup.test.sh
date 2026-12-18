#!/usr/bin/env bash
# db-daily-backup.sh 정리 시험 — 가짜 pg_dump·pg_restore·runuser로 돈다(autodeploy.test.sh 와 같은 방식).
# 운영 DB·운영 서비스·운영 폴더에는 접속하지 않는다. 지우는 것은 이 시험이 mktemp 로 만든 임시 폴더 안뿐이다.
# CI의 ubuntu 잡(API 자동 배포 판정 시험)에서 불린다.
#
# 시나리오: 31번째가 생기면 가장 오래된 1개만 지움 / 다른 이름·.partial·다른 폴더는 남김 /
#           덤프가 실패하면 아무것도 지우지 않음 / KEEP 이 숫자가 아니거나 7 미만이면 30 / KEEP=7 이면 7개만 남김
set -euo pipefail
unset LOVETREE_BACKUP_KEEP

repo_root=$(cd -- "$(dirname -- "$BASH_SOURCE")/.." && pwd)
script=$repo_root/deploy/host-com2/lovetree-api/db-daily-backup.sh
[[ -f "$script" ]] || { echo "DB_BACKUP_TEST=FAIL script_missing" >&2; exit 1; }
bash -n "$script" || { echo "DB_BACKUP_TEST=FAIL bash_n" >&2; exit 1; }

root=$(mktemp -d)
trap 'rm -rf -- "$root"' EXIT
fail() { echo "DB_BACKUP_TEST=FAIL $*" >&2; exit 1; }
pass() { echo "DB_BACKUP_TEST=OK $*"; }
assert_eq() {
  local expected=$1 actual=$2 label=$3
  [[ "$expected" == "$actual" ]] || fail "$label expected=[$expected] actual=[$actual]"
}

# 가짜 명령: pg_dump 은 내용을 찍거나 실패하고, pg_restore --list 는 파일이 있으면 성공하고, runuser 는 뒤의 명령을 그대로 실행한다.
fakebin=$root/fakebin
mkdir -p "$fakebin"
cat > "$fakebin/pg_dump" <<'FAKE'
#!/usr/bin/env bash
if [[ "$FAKE_PG_DUMP_FAIL" == 1 ]]; then echo "fake pg_dump failure" >&2; exit 1; fi
echo PGDMP-FAKE
FAKE
cat > "$fakebin/pg_restore" <<'FAKE'
#!/usr/bin/env bash
file=""
for arg in "$@"; do file=$arg; done
[[ -s "$file" ]]
FAKE
cat > "$fakebin/runuser" <<'FAKE'
#!/usr/bin/env bash
while [[ $# -gt 0 && "$1" != -- ]]; do shift; done
shift
exec "$@"
FAKE
chmod +x "$fakebin/pg_dump" "$fakebin/pg_restore" "$fakebin/runuser"

# #2845: 알림 도구는 가짜 .mjs 로 바꿔 부른 인자만 남긴다(진짜 .env·키는 건드리지 않는다).
node_bin=$(command -v node || true)
[[ -n "$node_bin" ]] || { echo "DB_BACKUP_TEST=FAIL node_missing" >&2; exit 1; }
notify_tool=$root/fake-notify.mjs
cat > "$notify_tool" <<'JS'
import { appendFileSync } from 'node:fs';
appendFileSync(process.env.FAKE_ALERT_LOG, JSON.stringify(process.argv.slice(2)) + '\n');
JS
: > "$root/fake.env"
: > "$root/alerts.log"

# 정리 대상과 같은 기준(이름이 정확히 lovetree-YYYYMMDDTHHMMSSZ.dump 인 것)으로 세고 이름을 낸다.
exact_names() {
  local f name
  for f in "$1"/lovetree-*.dump; do
    [[ -e "$f" ]] || continue
    name=$(basename "$f")
    if [[ "$name" =~ ^lovetree-[0-9]{8}T[0-9]{6}Z[.]dump$ ]]; then echo "$name"; fi
  done | sort
}
count_exact() { exact_names "$1" | awk 'END { print NR }'; }

# 2000년 이름의 옛 덤프를 만든다. 실행 시각의 새 덤프보다 항상 옛날이라 가장 오래된 쪽이 된다.
seed() {
  local dir=$1 count=$2 i name
  mkdir -p "$dir"
  for ((i = 1; i <= count; i++)); do
    printf -v name 'lovetree-20000101T%06dZ.dump' "$i"
    echo "old $i" > "$dir/$name"
  done
}

# 백업을 한 번 돌린다. 첫 인자는 폴더, 나머지는 KEY=VALUE 환경 변수다. 출력은 last.log 에 모은다.
run_backup() {
  local dir=$1
  shift
  : > "$root/alerts.log"
  env PATH="$fakebin:$PATH" LOVETREE_BACKUP_DIR="$dir" \
    FAKE_ALERT_LOG="$root/alerts.log" LOVETREE_OPS_NOTIFY_TOOL="$notify_tool" \
    LOVETREE_NODE_BIN="$node_bin" LOVETREE_ENV_FILE="$root/fake.env" \
    "$@" bash "$script" > "$root/last.log" 2>&1
}

# 1) 31번째가 생기면 가장 오래된 1개만 지운다.
d=$root/s1
seed "$d" 30
run_backup "$d" || fail "s1 backup failed: $(cat "$root/last.log")"
assert_eq 30 "$(count_exact "$d")" "s1 exact count"
[[ ! -s "$root/alerts.log" ]] || fail "s1 alert sent on success: $(cat "$root/alerts.log")"
[[ ! -e "$d/lovetree-20000101T000001Z.dump" ]] || fail "s1 oldest was not removed"
[[ -e "$d/lovetree-20000101T000002Z.dump" ]] || fail "s1 second oldest was removed"
newest=$(exact_names "$d" | tail -n 1)
[[ "$newest" != lovetree-2000* ]] || fail "s1 new dump is missing (newest=$newest)"

# 2) 다른 이름·.partial·다른 폴더는 건드리지 않는다.
d=$root/s2
seed "$d" 30
: > "$d/lovetree-backup-manual.dump"
: > "$d/lovetree-20000101T000099Z.dump.partial"
: > "$d/.lovetree-20000101T000098Z.dump.partial"
: > "$d/lovetree-20000101T000097Z.dump.bak"
: > "$d/other-20000101T000001Z.dump"
mkdir -p "$d/sub"
: > "$d/sub/lovetree-20000101T000001Z.dump"
run_backup "$d" || fail "s2 backup failed: $(cat "$root/last.log")"
for kept in lovetree-backup-manual.dump lovetree-20000101T000099Z.dump.partial .lovetree-20000101T000098Z.dump.partial lovetree-20000101T000097Z.dump.bak other-20000101T000001Z.dump sub/lovetree-20000101T000001Z.dump; do
  [[ -e "$d/$kept" ]] || fail "s2 removed $kept"
done
assert_eq 30 "$(count_exact "$d")" "s2 exact count"

# 3) 덤프가 실패하면 아무것도 지우지 않는다.
d=$root/s3
seed "$d" 31
rc=0
run_backup "$d" FAKE_PG_DUMP_FAIL=1 || rc=$?
[[ "$rc" -ne 0 ]] || fail "s3 failed dump did not fail the run"
assert_eq 31 "$(count_exact "$d")" "s3 exact count"
[[ -e "$d/lovetree-20000101T000001Z.dump" ]] || fail "s3 oldest removed after a failed dump"
# #2845: 실패한 백업은 운영 알림 도구를 한 번 부른다(성공 때는 부르지 않는다 — s1 확인).
assert_eq 1 "$(wc -l < "$root/alerts.log" | tr -d ' ')" "s3 alert count"
[[ "$(cat "$root/alerts.log")" == *'"--kind","backup_failed"'* ]] || fail "s3 alert kind: $(cat "$root/alerts.log")"
[[ "$(cat "$root/alerts.log")" == *'"--env"'* ]] || fail "s3 alert env flag missing"
grep -q 'LOVETREE_DB_BACKUP=FAIL' "$root/last.log" || fail "s3 fail line missing"

# 4) KEEP 이 숫자가 아니거나 7보다 작으면 30으로 본다.
for keep in abc 3 6 0; do
  d=$root/keep-$keep
  seed "$d" 30
  run_backup "$d" LOVETREE_BACKUP_KEEP=$keep || fail "keep=$keep backup failed: $(cat "$root/last.log")"
  assert_eq 30 "$(count_exact "$d")" "keep=$keep exact count"
done

# 5) KEEP=7 이면 가장 새 7개만 남는다.
d=$root/keep-7
seed "$d" 30
run_backup "$d" LOVETREE_BACKUP_KEEP=7 || fail "keep=7 backup failed: $(cat "$root/last.log")"
assert_eq 7 "$(count_exact "$d")" "keep=7 exact count"
[[ ! -e "$d/lovetree-20000101T000024Z.dump" ]] || fail "keep=7 kept seed 24"
[[ -e "$d/lovetree-20000101T000025Z.dump" ]] || fail "keep=7 removed seed 25"

# 6) 새 덤프는 정확한 이름으로 남고 .partial 은 남지 않는다.
d=$root/fresh
mkdir -p "$d"
run_backup "$d" || fail "fresh backup failed: $(cat "$root/last.log")"
assert_eq 1 "$(count_exact "$d")" "fresh exact count"
leftover=$(find "$d" -maxdepth 1 -name '*.partial' -print -quit)
[[ -z "$leftover" ]] || fail "partial file left behind: $leftover"

pass "7개 시나리오 통과(31번째 1개 삭제, 다른 이름 보존, 실패 시 무삭제, KEEP 기본값, KEEP=7, 새 덤프, 실패 알림)"
